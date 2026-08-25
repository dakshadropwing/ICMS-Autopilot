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
				<?php if($_GET['msg'] == 'update') { ?>
				 <div class="alert alert-success">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Updated Successfully..!
				</div>
				<?php } ?>	
				<?php if($_GET['msg'] == 'add') { ?>
				 <div class="alert alert-success">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Added Successfully..!
				</div>
				<?php } ?>
      			<div class="widget-header">
					
					<h3>Add/Update Vendor</h3>
                    <a href="vendors.php"><button style="float:right; margin:2px;" class="btn btn-success "><< Back</button></a>
				</div> <!-- /widget-header -->
				
				<div class="widget-content">
                 <form method="post" id="form" class="form-horizontal col-md-4" enctype="multipart/form-data">
								<?php if(isset($_GET['id'])) { $id = $_GET['id']; 
								$sql = $con->query("select * from `vendors` where `entry_id` = $id");
								
								$res = $sql->fetch(PDO::FETCH_OBJ);
								?>
								<input type="hidden" name="act" value="<?php echo $id; ?>" />
								
								<?php } ?>

						
						<fieldset>
						    <div class="form-group">
						      <label for="name" class="col-lg-4">Vendor Name</label>

								<div class="col-lg-8">
						 <input type="text" name="name" id="name" class="form-control" value="<?php echo stripslashes($res->name); ?>"  >
								</div>
						    </div>

						    <div class="form-group">
						      <label for="name" class="col-lg-4">Link</label>

								<div class="col-lg-8">
						 <textarea name="link" class="form-control" rows="3"><?php echo stripslashes($res->link); ?></textarea>
								</div>
						    </div>

				          
						    <div class="form-group">
						    	<div class="col-lg-4"></div>

						    	<div class="col-lg-8">
						      <button name="submit" type="submit" class="btn btn-success"> Add/Update</button>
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
if(isset($_POST['submit']))
{
	$nbranches = addslashes(implode(',',$_POST['branches']));
foreach ($_POST AS $key => $value) {
 $_POST[$key] = addslashes($value);
}
extract($_POST);


if(isset($_POST['act'])) {
$act = $_POST['act'];


$result = $con->query("UPDATE  `vendors` SET  `name` =  '$name',`link` =  '$link' WHERE  `entry_id` = $act");
if($result)
{
 echo "<script>document.location.href='vendors.php?msg=update'</script>";
} 


} else {

 $result = $con->query("INSERT INTO `vendors` (`name`, `link`) VALUES ('$name', '$link')");
 if($result)
 {
 	
    echo "<script>document.location.href='vendors.php?msg=add'</script>";
 }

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
						name:
						{
							required: true
						},
						duration:
						{
							required: true,
							digits: true
						}
					},
					
					// Messages for form validation
					messages:
					{
						
						name:
						{
							required: 'Please enter vendior name'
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