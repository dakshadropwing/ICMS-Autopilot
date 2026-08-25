<?php require_once "includes/header.php"; ?>  
    
<div class="main">

    <div class="container">


      <div class="row">
      	
      	<div class="col-md-12">
      		
      		<div class="widget stacked">
<?php if($_GET['msg'] == 'update') { ?>
				 <div class="alert alert-success">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Updated Successfully..!
				</div>
				<?php } ?>	
				<?php if($_GET['msg'] == 'err') { ?>
				 <div class="alert alert-danger alert-dismissable">
                                              <button type="button" class="close" data-dismiss="alert">&times;</button>
                                              Invalid Current Password.
                                            </div>
											<?php } ?>
      			<div class="widget-header">
					
					<h3>Change Password</h3>
				</div> <!-- /widget-header -->
				
				<div class="widget-content">



					
					<form method="post" id="form" class="form-horizontal col-md-7" enctype="multipart/form-data">
								<?php if(isset($_GET['id'])) { $id = base64_decode($_GET['id']); 
								$sql = "select * from `sites` where `entry_id` = $id";
								$result = mysql_query($sql);
								$res = mysql_fetch_object($result);
								?>
								<input type="hidden" name="act" value="<?php echo $id; ?>" />
								
								<?php } ?>

						
						<fieldset>
						    <div class="form-group">
						      <label for="name" class="col-lg-4">Old Password</label>

								<div class="col-lg-8">
						 <input type="text" name="opwd" id="opwd" class="form-control" value=""  >
								</div>
						    </div>

						    <div class="form-group">
						      <label for="email" class="col-lg-4">New Password</label>

						      <div class="col-lg-8">
						        <input type="text" name="pwd" id="pwd" class="form-control" value=""  >
						        </div>
						    </div>


							<br />
				          
						    <div class="form-group">
						    	<div class="col-lg-4"></div>

						    	<div class="col-lg-8">
						      <button type="submit" class="btn btn-success"> Update Password</button>
						  </div>
						    </div>
						  </fieldset>
						</form>
					
				</div> <!-- /widget-content -->
					
			</div> <!-- /widget -->					
			
	    </div> <!-- /col-md-12 -->     	
      	
      	
      </div> <!-- /row -->




    </div> <!-- /container -->
    
</div> <!-- /main -->
    

<?php require_once "includes/footer.php"; ?>
<?php
if(isset($_POST['pwd']))
{
extract($_POST);
 $lid = $_SESSION['login_id'];

$admin = $con->query("select * from admin where entry_id = $lid");
 $admin = $admin->fetch(PDO::FETCH_OBJ); 
 $db_password = $admin->password;
if(password_verify($opwd,$db_password))
{
	$update_pwd = $con->prepare("update admin set password = :password where entry_id = :lid");
	$up =$update_pwd->execute([
        'password' => password_hash($pwd, PASSWORD_BCRYPT, [12]),
        'lid' => $lid
		]);
	if($up){
		echo "<script>document.location.href='change-password.php?msg=update'</script>";
	} else {
		echo "<script>document.location.href='change-password.php?msg=err2'</script>";
	}
} else {

	echo "<script>document.location.href='change-password.php?msg=err'</script>";
}

}
?>

<!-- validation init -->
		<script type="text/javascript">
			$(function()
			{
						
				$("#form").validate(
				{
					// Rules for form validation
					rules:
					{
						opwd:
						{
							required: true
						},
						pwd:
						{
							required: true
						}
					},
					
					// Messages for form validation
					messages:
					{
						
						opwd:
						{
							required: 'Please enter your old password',
						},
						
						pwd:
						{
							required: 'Please enter your new password'
						}
					},					
					
					// Do not change code below
					errorPlacement: function(error, element)
					{
						error.appendTo(element.parent());
					}
				});
			});			
		</script>
		<!--/ validation init -->