<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<?php
include('../connection.php');

include('registration_action.php');
?>
<meta http-equiv="Content-Type" content="text/html; charset=utf-8" />
<title>Universal Adminv</title>
<link href="styles.css" rel="stylesheet" type="text/css" />
<link href="stylesheet.css" rel="stylesheet" type="text/css" />
<link href="stylesheet1.css" rel="stylesheet" type="text/css" />
</head>

<body>
<table width="900" border="0" align="center" cellpadding="0" cellspacing="0">
  <tr>
    <td align="center" valign="top"><?php include("session_making.php");?></td>
  </tr>
  <tr>
    <td align="left" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="left" valign="top"><table width="100%" border="0" cellspacing="0" cellpadding="0">
      <tr>
        <td width="27" align="left" valign="top" class="tbtoplft"></td>
        <td width="846" align="center" valign="middle" class="tbtopbg"><span class="tttxt"> Staff View </span></td>
        <td width="27" align="left" valign="top" class="tbtoprit">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="right" valign="middle" bgcolor="#F2FAFD"><a href="admin_staff_registration.php"><img src="images/new_ico/add.jpg" alt="img" width="15" height="15" border="0" title="add" /></a></td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tblftbg">&nbsp;</td>
        <td align="center" valign="middle" bgcolor="#F2FAFD">
        <form name="form1" method="post" action="">
									<table bgcolor="#F4F4F4" align="center" cellpadding="0" cellspacing="0" width="97%" class="tablebor">
<tr>
											<td align="left" width="12%" class="formtxt">Staff id</td>
				      <td align="left" width="25%" class="formtxt">Staff Name</td>
				      <td colspan="3" align="left" class="formtxt">Mail</td>
				      <td align="left" width="17%" class="formtxt">Destination</td>
			      <td width="14%" align="left" class="formtxt">Actions</td>
									  </tr>
										<tr><td colspan="7"><hr style="color:#F4F4F4;" /></td></tr>
										
													<tr>
														<td align="left" class="fonttab"></td>
														<td align="left" class="fonttab"></td>
														<td width="5%" align="left" class="fonttab"></td>
														<td width="13%" align="left" class="fonttab"></td>
														<td width="14%" align="left" class="fonttab"></td>													
														<td align="left">														</td>
													</tr>
													 
												<?php
											$select = "select * from t_registration";
											$qry = mysql_query($select);
											while($fetch = mysql_fetch_array($qry)){
											?>
												<tr>
													<td align="left" class="innerformtxt"><?php echo $fetch['f_staff_id']; ?></td>
												  <td align="left" class="innerformtxt"><?php echo $fetch['f_staff_name']; ?></td>
												  <td colspan="3" align="left" class="innerformtxt"><?php echo $fetch['f_mail']; ?></td>
												  <td align="left" class="innerformtxt"><?php echo $fetch['f_destination']; ?></td>												
											  <td align="left">
														<?php 
															if($fetch['f_status'] == "Active"){ ?>
																<a href="admin_staff_view.php?id=<?php echo $fetch['f_reg_id'];?>&amp;act=InActive&pid=<?php echo $_REQUEST['f_reg_id'];?>"><img src="images/new_ico/right.jpg" width="20" height="20"  border="0" title="Deactive" onClick="return confirm('Do you really want to Deactivate?');" /></a>
															<?php } else{ ?>
																<a href="admin_staff_view.php?id=<?php echo $fetch['f_reg_id'];?>&amp;act=Active&pid=<?php echo $_REQUEST['f_reg_id'];?>"><img src="images/new_ico/fals.jpg" width="20" height="20"  border="0" title="Active" onClick="return confirm('Do you really want to Activate?');" /></a>
															<?php }
														?>
														<a href="admin_staff_registration_edit.php?id=<?php echo $fetch['f_reg_id']; ?>"><img src="images/new_ico/edit.jpg" width="15" height="15" border="0" title="Edit" alt="Edit" /></a>													</td>
									  </tr>
												 
											<?php } 
										?>
									</table>
        </form>        </td>
        <td align="left" valign="top" class="tbritbg">&nbsp;</td>
      </tr>
      <tr>
        <td align="left" valign="top" class="tbdowlft">&nbsp;</td>
        <td align="center" valign="middle" class="tbdowbg">&nbsp;</td>
        <td align="left" valign="top" class="tbdowrit">&nbsp;</td>
      </tr>
    </table></td>
  </tr>
  <tr>
    <td align="center" valign="top" height="10"></td>
  </tr>
  <tr>
    <td align="center" valign="top"><?php include("admin_footer.php");?></td>
  </tr>
</table>
</body>
</html>
