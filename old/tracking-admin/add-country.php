<?php require_once "includes/header.php"; ?>  
    
<div class="main">

    <div class="container">


      <div class="row">
      	
      	<div class="col-md-12">
      		
      		<div class="widget stacked">
	<?php if($_GET['msg'] == 'exist') { ?>
				 <div class="alert alert-warning">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Sorry, Username Already Existed.
				</div>
				<?php } ?>
      			<div class="widget-header">
					
					<h3>Add/Update Country</h3>
                    <a href="countries.php"><button style="float:right; margin:2px;" class="btn btn-success "><< Back</button></a>
				</div> <!-- /widget-header -->
				
				<div class="widget-content">
                 <form method="post" id="form" class="form-horizontal col-md-4" enctype="multipart/form-data">
								<?php if(isset($_GET['id'])) { $id = $_GET['id']; 
								$sql = $con->query("select * from `countries` where `id` = $id");
								
								$res = $sql->fetch(PDO::FETCH_OBJ);
								?>
								<input type="hidden" name="act" value="<?php echo $id; ?>" />
								
								<?php } ?>

						
						<fieldset>
						    <div class="form-group">
						      <label for="name" class="col-lg-4">Country</label>

								<div class="col-lg-8">
						 <input type="text" name="country" id="country" class="form-control" value="<?php echo stripslashes($res->country); ?>"  >
								</div>
						    </div>

						   <!--  <div class="form-group">
						      <label for="name" class="col-lg-4">Username</label>

								<div class="col-lg-8">
						 <input type="text" name="username" id="username" class="form-control" value="<?php echo stripslashes($res->username); ?>"  >
								</div>
						    </div>

						    <div class="form-group">
						      <label for="name" class="col-lg-4">Password</label>

								<div class="col-lg-8">
						 <input type="text" name="password" id="password" class="form-control" value="<?php echo stripslashes($res->password); ?>"  >
								</div>
						    </div> -->

						   

						
				          
						    <div class="form-group">
						    	<div class="col-lg-4"></div>

						    	<div class="col-lg-8">
						      <button type="submit" class="btn btn-success"> Add/Update</button>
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
if(isset($_POST['country']))
{
foreach ($_POST AS $key => $value) {
 $_POST[$key] = addslashes($value);
}
extract($_POST);

$pwd = password_hash($password, PASSWORD_BCRYPT, [12]);

if(isset($_POST['act'])) {
$act = $_POST['act'];

$data = $con->query("select * from countries where id = $act");
$data = $data->fetch(PDO::FETCH_OBJ);

/*if($data->username != $username)
{
 $check = $con->query("select * from cities where username = '$username'");
 if($check->rowCount() == 0){
 	$ok = 0;
 } else {
 	$ok = 1;
 }
} else {
	$ok = 0;
}*/
/*if($ok == 0) {*/
$result = $con->query("UPDATE  `countries` SET  `country` =  '$country' WHERE  `id` = $act");
if($result)
{
 echo "<script>document.location.href='countries.php?msg=update'</script>";
} 
/*} else {
	echo "<script>document.location.href='add-city.php?id=$act&msg=exist'</script>";
}*/

} else {
/*$check = $con->query("select * from cities where username = '$username'");
if($check->rowCount() == 0){*/
 $result = $con->query("INSERT INTO `countries` (`country`) VALUES ('$country')");
 if($result)
 {
    echo "<script>document.location.href='countries.php?msg=add'</script>";
 }
/*} else {
	echo "<script>document.location.href='add-city.php?msg=exist'</script>";
}*/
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
						country:
						{
							required: true
						},
						username:
						{
							required: true
						},
						password:
						{
							required: true
						}
					},
					
					// Messages for form validation
					messages:
					{
						
						country:
						{
							required: 'Please enter country'
						},
						username:
						{
							required: 'Please enter username'
						},
						password:
						{
							required: 'Please enter password'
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