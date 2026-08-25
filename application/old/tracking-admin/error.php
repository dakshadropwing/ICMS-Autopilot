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
				<?php if($_GET['msg'] == 'add') { ?>
				 <div class="alert alert-success">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Added Successfully..!
				</div>
				<?php } ?>
				<?php if($_GET['msg'] == 'delete') { ?>
				 <div class="alert alert-success">
				  <button type="button" class="close" data-dismiss="alert">&times;</button>
				    Deleted Successfully..!
				</div>
				<?php } ?>	
      			<div class="widget-header">
					
					<h3>Page Not Found</h3>
                 
				</div> <!-- /widget-header -->
				
				<div class="widget-content">
                 <h4 align="center">Sorry, Your looking page was not found or it is under working</h4>

				</div> <!-- /widget-content -->
					
			</div> <!-- /widget -->					
			
	    </div> <!-- /col-md-12 -->     	
      	
      	
      </div> <!-- /row -->




    </div> <!-- /container -->
    
</div> <!-- /main -->
    

<?php require_once "includes/footer.php"; ?>
